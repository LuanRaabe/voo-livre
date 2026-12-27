// Streaming controlado: só chunks em raio 2 existem na cena (máx. 25).
// Fila de montagem com orçamento por frame, prioridade na direção do voo;
// o que sai do raio é desmontado (dispose) e reaproveitado.
// Build 43: pré-leitura do mapa inteiro em segundo plano (os JSONs dos
// chunks ficam em memória, o 3D entra sem esperar rede) e troca de
// nível sem sumir (constrói o novo no mesmo frame antes de largar o
// antigo, sem piscar a silhueta distante).
import { CONFIG, CHUNKS_PER_SIDE } from '../config';
import type { ChunkData, CityData } from './cityTypes';
import { ChunkBuilder, BuiltChunk, ChunkDetail } from './chunkBuilder';

interface Entry {
  key: string; cx: number; cz: number; data?: ChunkData;
  built?: BuiltChunk; builtLevel?: ChunkDetail; level: ChunkDetail;
}
export class ChunkStreamer {
  entries = new Map<string, Entry>();
  dataMap = new Map<string, ChunkData>();
  private queue: Entry[] = [];
  private queued = new Set<string>();
  private fetching = new Set<string>();
  private prefetched = new Map<string, ChunkData>();
  private pending = new Map<string, Promise<ChunkData>>();
  private gen = 0;
  prefetchedCount = 0;
  onChange: () => void = () => {};
  // Chunk ganhou (true) ou perdeu (false) o 3D na cena: a silhueta
  // distante usa isso pra se esconder/voltar.
  onChunkBuilt: (cx: number, cz: number, built: boolean) => void = () => {};
  // Fim da pré-leitura: lista ordenada de todos os chunks da cidade.
  onAllChunks: (chunks: ChunkData[]) => void = () => {};
  lastError = '';
  updateCalls = 0; buildsAttempted = 0;
  constructor(private scene: any, private city: CityData, private builder: ChunkBuilder) {}
  get activeCount() { return [...this.entries.values()].filter(e => e.built).length; }
  get queueLength() { return this.queue.length; }
  get readyCount() { return this.prefetched.size; }

  // Pré-lê todos os chunks da cidade em segundo plano, dos mais perto do
  // jogador pros mais longe (o que dá pra ver carrega primeiro). Ao
  // terminar, entrega a lista ordenada em onAllChunks. Chunk que entra
  // no raio depois disso já vem do cache em memória, sem esperar rede.
  prefetchAll(px: number, pz: number): void {
    const gen = this.gen;
    const CS = CONFIG.cellSize, CH = CONFIG.chunkCells, N = CONFIG.cityCells;
    const jobs: { cx: number; cz: number; d: number }[] = [];
    for (let cz = 0; cz < CHUNKS_PER_SIDE; cz++) for (let cx = 0; cx < CHUNKS_PER_SIDE; cx++) {
      const wx = (cx * CH - N / 2) * CS + (CH * CS) / 2;
      const wz = (cz * CH - N / 2) * CS + (CH * CS) / 2;
      jobs.push({ cx, cz, d: Math.hypot(wx - px, wz - pz) });
    }
    jobs.sort((a, b) => a.d - b.d);
    let next = 0;
    const collected: ChunkData[] = [];
    const worker = async () => {
      while (next < jobs.length) {
        const job = jobs[next++];
        try {
          const data = await this.loadData(job.cx, job.cz, gen);
          if (gen !== this.gen) return;
          collected.push(data);
        } catch (err) {
          if (gen !== this.gen) return;
          console.warn('chunk preload falhou', job.cx + ',' + job.cz, err);
        }
      }
    };
    const n = Math.min(Math.max(1, CONFIG.prefetchConcurrency), jobs.length);
    Promise.all(Array.from({ length: n }, worker)).then(() => {
      if (gen !== this.gen) return;
      collected.sort((a, b) => a.chunk[1] - b.chunk[1] || a.chunk[0] - b.chunk[0]);
      this.onAllChunks(collected);
    });
  }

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
      else if (e.level !== level) { // anel mudou: remonta no nível novo
        e.level = level;
        if (e.built && e.builtLevel !== level) this.enqueue(e);
      }
    }
    // Desmonta o que saiu do raio (a silhueta cinza do chunk volta)
    for (const [key, e] of [...this.entries]) {
      if (!desired.has(key)) {
        const wasBuilt = !!e.built;
        this.unbuild(e);
        this.entries.delete(key); this.dataMap.delete(key);
        this.queued.delete(key);
        this.queue = this.queue.filter(q => q !== e);
        if (wasBuilt) this.onChunkBuilt(e.cx, e.cz, false);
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
      this.queued.delete(e.key);
      builtThisFrame++; this.buildsAttempted++;
      if (!this.entries.has(e.key) || !e.data) continue;
      if (e.built && e.builtLevel === e.level) continue;
      let built: BuiltChunk;
      try {
        built = this.builder.build(e.data, this.city.manifest, e.level);
      } catch (err: any) {
        this.lastError = String(err && err.message || err);
        console.error('chunk build falhou', e.key, err);
        continue;
      }
      // Troca atômica no mesmo frame: o 3D novo entra e o antigo sai em
      // seguida, sem o chunk sumir nem a silhueta piscar no meio.
      if (e.built) {
        this.scene.remove(e.built.group); this.builder.dispose(e.built.group);
        e.built = undefined;
      }
      e.built = built; e.builtLevel = e.level;
      this.scene.add(built.group);
      this.onChunkBuilt(e.cx, e.cz, true);
      this.onChange();
    }
  }
  private enqueue(e: Entry) {
    if (this.queued.has(e.key)) return;
    this.queued.add(e.key); this.queue.push(e);
  }
  private loadData(cx: number, cz: number, gen: number): Promise<ChunkData> {
    const key = cx + ',' + cz;
    const cached = this.prefetched.get(key);
    if (cached) return Promise.resolve(cached);
    const inflight = this.pending.get(key);
    if (inflight) return inflight;
    const p = this.city.loadChunk(cx, cz).then(data => {
      if (this.pending.get(key) === p) this.pending.delete(key);
      if (gen === this.gen) { this.prefetched.set(key, data); this.prefetchedCount++; }
      return data;
    }, err => {
      if (this.pending.get(key) === p) this.pending.delete(key);
      throw err;
    });
    this.pending.set(key, p);
    return p;
  }
  private fetch(e: Entry) {
    const cached = this.prefetched.get(e.key);
    if (cached) { this.deliver(e, cached); return; }
    if (this.fetching.has(e.key)) return;
    this.fetching.add(e.key);
    const gen = this.gen;
    this.loadData(e.cx, e.cz, gen).then(data => {
      if (gen !== this.gen) return;
      this.fetching.delete(e.key);
      this.deliver(e, data);
    }).catch(err => {
      if (gen !== this.gen) return;
      this.fetching.delete(e.key);
      console.warn('chunk falhou', e.key, err);
    });
  }
  private deliver(e: Entry, data: ChunkData) {
    if (!this.entries.has(e.key)) return;
    e.data = data; this.dataMap.set(e.key, data);
    if (!e.built || e.builtLevel !== e.level) this.enqueue(e);
    this.onChange();
  }
  private unbuild(e: Entry) {
    if (e.built) {
      this.scene.remove(e.built.group); this.builder.dispose(e.built.group);
      e.built = undefined; e.builtLevel = undefined;
    }
  }
  disposeAll() {
    this.gen++; // invalida pré-leitura/fetch em voo desta cidade
    for (const e of this.entries.values()) this.unbuild(e);
    this.entries.clear(); this.dataMap.clear(); this.queue = [];
    this.queued.clear(); this.fetching.clear(); this.pending.clear();
    this.prefetched.clear(); this.prefetchedCount = 0;
  }
}
export function chunksInRadius(cx: number, cz: number, r: number): string[] {
  const out: string[] = [];
  for (let z = cz - r; z <= cz + r; z++) for (let x = cx - r; x <= cx + r; x++) out.push(x + ',' + z);
  return out;
}
