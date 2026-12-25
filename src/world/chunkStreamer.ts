// Streaming controlado: só chunks em raio 2 existem na cena (máx. 25).
// Fila de montagem com orçamento por frame, prioridade na direção do voo;
// o que sai do raio é desmontado (dispose) e reaproveitado.
import { CONFIG, CHUNKS_PER_SIDE } from '../config';
import type { ChunkData, CityData } from './cityTypes';
import { ChunkBuilder, BuiltChunk, ChunkDetail } from './chunkBuilder';

interface Entry { key: string; cx: number; cz: number; data?: ChunkData; built?: BuiltChunk; level: ChunkDetail; }
export class ChunkStreamer {
  entries = new Map<string, Entry>();
  dataMap = new Map<string, ChunkData>();
  private queue: Entry[] = [];
  private fetching = new Set<string>();
  onChange: () => void = () => {};
  lastError = '';
  updateCalls = 0; buildsAttempted = 0;
  constructor(private scene: any, private city: CityData, private builder: ChunkBuilder) {}
  get activeCount() { return [...this.entries.values()].filter(e => e.built).length; }
  get queueLength() { return this.queue.length; }

  update(px: number, pz: number, heading: number) {
    this.updateCalls++;
    const ccx = Math.floor(px / (CONFIG.cellSize * CONFIG.chunkCells) + CHUNKS_PER_SIDE / 2);
    const ccz = Math.floor(pz / (CONFIG.cellSize * CONFIG.chunkCells) + CHUNKS_PER_SIDE / 2);
    const R = CONFIG.streamRadius;
    const desired = new Set<string>();
    for (let cz = ccz - R; cz <= ccz + R; cz++) for (let cx = ccx - R; cx <= ccx + R; cx++) {
      if (cx < 0 || cz < 0 || cx >= CHUNKS_PER_SIDE || cz >= CHUNKS_PER_SIDE) continue;
      const key = cx + ',' + cz; desired.add(key);
      // Nível por anel (build 32): 2 centro, 1 vizinho, 0 externo.
      const ring = Math.max(Math.abs(cx - ccx), Math.abs(cz - ccz));
      const level = (ring === 0 ? 2 : ring === 1 ? 1 : 0) as ChunkDetail;
      let e = this.entries.get(key);
      if (!e) { e = { key, cx, cz, level }; this.entries.set(key, e); this.fetch(e); }
      else if (e.level !== level && e.built) { // anel mudou: remonta no nível novo
        this.unbuild(e); e.level = level; this.queue.push(e);
      } else e.level = level;
    }
    // Desmonta o que saiu do raio
    for (const [key, e] of [...this.entries]) {
      if (!desired.has(key)) {
        this.unbuild(e);
        this.entries.delete(key); this.dataMap.delete(key);
        this.queue = this.queue.filter(q => q !== e);
        this.onChange();
      }
    }
    // Fila: prioridade perto e na direção do voo, orçamento por frame
    const fx = Math.sin(heading), fz = Math.cos(heading);
    this.queue.sort((a, b) => {
      const score = (e: Entry) => {
        const dx = e.cx - ccx, dz = e.cz - ccz;
        return Math.hypot(dx, dz) - (dx * fx + dz * fz) * 0.6;
      };
      return score(a) - score(b);
    });
    const t0 = performance.now();
    let builtThisFrame = 0;
    // Orçamento por frame, mas sempre monta pelo menos 2 pra fila nunca travar.
    while (this.queue.length && (builtThisFrame < 2 || performance.now() - t0 < CONFIG.buildBudgetMs)) {
      const e = this.queue.shift()!;
      builtThisFrame++; this.buildsAttempted++;
      if (!this.entries.has(e.key) || !e.data || e.built) continue;
      try {
        e.built = this.builder.build(e.data, this.city.manifest, e.level);
      } catch (err: any) {
        this.lastError = String(err && err.message || err);
        console.error('chunk build falhou', e.key, err);
        continue;
      }
      this.scene.add(e.built.group);
      this.onChange();
    }
  }
  private fetch(e: Entry) {
    if (this.fetching.has(e.key)) return;
    this.fetching.add(e.key);
    this.city.loadChunk(e.cx, e.cz).then(data => {
      this.fetching.delete(e.key);
      if (!this.entries.has(e.key)) return;
      e.data = data; this.dataMap.set(e.key, data);
      this.queue.push(e); this.onChange();
    }).catch(err => { this.fetching.delete(e.key); console.warn('chunk falhou', e.key, err); });
  }
  private unbuild(e: Entry) {
    if (e.built) { this.scene.remove(e.built.group); this.builder.dispose(e.built.group); e.built = undefined; }
  }
  disposeAll() {
    for (const e of this.entries.values()) this.unbuild(e);
    this.entries.clear(); this.dataMap.clear(); this.queue = [];
  }
}
export function chunksInRadius(cx: number, cz: number, r: number): string[] {
  const out: string[] = [];
  for (let z = cz - r; z <= cz + r; z++) for (let x = cx - r; x <= cx + r; x++) out.push(x + ',' + z);
  return out;
}
