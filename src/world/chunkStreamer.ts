// Streaming controlado: chunk entra no 3D no raio 2 e só desmonta ao
// sair do raio 3 (histerese, build 45: voar paralelo à fronteira não
// monta/desmonta o mesmo chunk sem parar; máx. 49 na cena, o anel 3
// fica no LOD externo). Fila de montagem com orçamento por frame,
// prioridade na direção do voo; o que sai do raio de retenção é
// desmontado (dispose) e reaproveitado.
// Build 43: pré-leitura do mapa inteiro em segundo plano (os JSONs dos
// chunks ficam em memória, o 3D entra sem esperar rede) e troca de
// nível sem sumir (constrói o novo no mesmo frame antes de largar o
// antigo, sem piscar a silhueta distante).
// Build 45: pré-leitura direcional (quem está na frente do voo lê
// antes de quem está atrás, na mesma distância) e os chunks longe só
// leem em idle, sem disputar rede/CPU com a montagem inicial do raio;
// cada chunk que chega avisa em onChunkData, e a silhueta distante
// monta incremental a partir disso.
import { CONFIG, chunksPerSide } from '../config';
import type { ChunkData, CityData } from './cityTypes';
import { ChunkBuilder, BuiltChunk, ChunkDetail } from './chunkBuilder';
import { chunkIndexAtWorld, chunkKeyAtWorld } from './chunkKey';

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
  // Chunk acabou de entrar no cache (pré-leitura ou fetch do raio),
  // uma vez por chunk: a silhueta distante monta a partir daqui,
  // sem esperar o mapa inteiro.
  onChunkData: (chunk: ChunkData) => void = () => {};
  // Chunks despejados do cache por ficarem longe da janela
  // (build 60): a silhueta distante remove as caixas deles, pra
  // memória acompanhar a janela e não o caminho percorrido.
  onChunksEvicted: (chunks: [number, number][]) => void = () => {};
  // Build 59: janela de pré-leitura em chunks (0 = mapa inteiro,
  // comportamento do Modo Livre). No mapa grande da História o main
  // liga a janela e ela rola junto com o jogador no update(): só
  // baixa o que está ao redor, nunca os 5.184 chunks de uma vez.
  prefetchWindowChunks = 5;
  private lastPrefetchChunk = '';
  lastError = '';
  updateCalls = 0; buildsAttempted = 0;
  constructor(private scene: any, private city: CityData, private builder: ChunkBuilder) {}
  get activeCount() { return [...this.entries.values()].filter(e => e.built).length; }
  get activeChunkKeys(): ReadonlySet<string> {
    const keys = new Set<string>();
    for (const [key, entry] of this.entries)
      if (entry.built) keys.add(key);
    return keys;
  }
  get queueLength() { return this.queue.length; }
  get readyCount() { return this.prefetched.size; }

  // Pré-lê todos os chunks da cidade em segundo plano. A ordem é por
  // distância com viés direcional: na mesma distância, o chunk na
  // direção do voo lê antes do que está atrás (é pra lá que o jogador
  // vai precisar do 3D). Chunk longe (além do anel de retenção) só lê
  // quando a fila de montagem está vazia, em idle — a montagem inicial
  // do raio não disputa rede/CPU com o fundo do mapa. Ao terminar,
  // entrega a lista ordenada em onAllChunks; cada chunk que chega
  // avisa antes em onChunkData. Chunk que entra no raio depois disso
  // já vem do cache em memória, sem esperar rede.
  prefetchAll(px: number, pz: number, heading = 0): void {
    const gen = this.gen;
    const CS = CONFIG.cellSize, CH = CONFIG.chunkCells, N = CONFIG.cityCells;
    const fx = Math.sin(heading), fz = Math.cos(heading);
    const farDist = (CONFIG.streamKeepRadius + 1) * CH * CS;
    const jobs: { cx: number; cz: number; d: number; score: number }[] = [];
    const win = this.prefetchWindowChunks;
    const pcx = chunkIndexAtWorld(px), pcz = chunkIndexAtWorld(pz);
    this.lastPrefetchChunk = pcx + ',' + pcz;
    if (win > 0) this.evictFar(pcx, pcz, win + CONFIG.prefetchEvictMarginChunks);
    for (let cz = 0; cz < chunksPerSide(); cz++) for (let cx = 0; cx < chunksPerSide(); cx++) {
      if (win > 0 && Math.max(Math.abs(cx - pcx), Math.abs(cz - pcz)) > win) continue;
      if (win > 0 && (this.prefetched.has(cx + ',' + cz) || this.pending.has(cx + ',' + cz))) continue;
      const wx = (cx * CH - N / 2) * CS + (CH * CS) / 2;
      const wz = (cz * CH - N / 2) * CS + (CH * CS) / 2;
      const dx = wx - px, dz = wz - pz;
      const d = Math.hypot(dx, dz);
      // cos do ângulo com a direção do voo: frente lê como se estivesse
      // até 35% mais perto, costas até 35% mais longe.
      const cos = d > 0 ? (dx * fx + dz * fz) / d : 0;
      jobs.push({ cx, cz, d, score: d * (1 - 0.35 * cos) });
    }
    jobs.sort((a, b) => a.score - b.score);
    let next = 0;
    const collected: ChunkData[] = [];
    const worker = async () => {
      while (next < jobs.length) {
        const job = jobs[next++];
        // Fundo do mapa espera a montagem do raio respirar (com teto:
        // fila travada por qualquer motivo não pode parar a pré-leitura).
        let waits = 0;
        while (job.d > farDist && this.queue.length > 0 && gen === this.gen && waits++ < 16) {
          await idleWait();
        }
        if (gen !== this.gen) return;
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
      if (gen !== this.gen || win > 0) return; // janela: sem "mapa inteiro"
      collected.sort((a, b) => a.chunk[1] - b.chunk[1] || a.chunk[0] - b.chunk[0]);
      this.onAllChunks(collected);
    });
  }

  // Despeja do cache o chunk que ficou além da janela + margem
  // (build 60): voar os 9,2 km da Cidade Grande não acumula os
  // 5.184 chunks na memória — o cache fica limitado a
  // (2*(janela+margem)+1)^2. Chunk com 3D na cena ou na fila de
  // montagem nunca sai (raio de streaming é bem menor que a
  // janela, então isso é só cinto de segurança). Se o jogador
  // voltar, a pré-leitura relê e onChunkData avisa de novo.
  private evictFar(pcx: number, pcz: number, radius: number): void {
    const evicted: [number, number][] = [];
    for (const key of [...this.prefetched.keys()]) {
      if (this.entries.has(key)) continue;
      const comma = key.indexOf(',');
      const cx = Number(key.slice(0, comma)), cz = Number(key.slice(comma + 1));
      if (Math.max(Math.abs(cx - pcx), Math.abs(cz - pcz)) <= radius) continue;
      this.prefetched.delete(key);
      evicted.push([cx, cz]);
    }
    if (evicted.length) this.onChunksEvicted(evicted);
  }

  update(px: number, pz: number, heading: number) {
    this.updateCalls++;
    const ccx = chunkIndexAtWorld(px), ccz = chunkIndexAtWorld(pz);
    if (this.prefetchWindowChunks > 0 && this.lastPrefetchChunk !== ccx + ',' + ccz)
      this.prefetchAll(px, pz, heading);
    const R = CONFIG.streamRadius;
    const desired = new Set<string>();
    for (let cz = ccz - R; cz <= ccz + R; cz++) for (let cx = ccx - R; cx <= ccx + R; cx++) {
      if (cx < 0 || cz < 0 || cx >= chunksPerSide() || cz >= chunksPerSide()) continue;
      const key = cx + ',' + cz; desired.add(key);
      // Nível por anel (build 32): 2 centro, 1 vizinho, 0 externo.
      const ring = Math.max(Math.abs(cx - ccx), Math.abs(cz - ccz));
      const level = (ring === 0 ? 2 : ring === 1 ? 1 : 0) as ChunkDetail;
      let e = this.entries.get(key);
      if (!e) { e = { key, cx, cz, level }; this.entries.set(key, e); this.fetch(e); }
      else {
        // Anel mudou: remonta no nível novo. Quem voltou do anel de
        // retenção sem 3D (saiu da fila lá) entra na fila de novo.
        e.level = level;
        if (e.data && (!e.built || e.builtLevel !== level)) this.enqueue(e);
      }
    }
    // Histerese: fora do raio 2 mas dentro do raio de retenção (3), o
    // chunk fica como está — 3D montado continua, sem montar/desmontar
    // na fronteira; quem ainda não montou só sai da fila (não vale
    // gastar orçamento fora do raio) e o dado fica pra volta ser
    // instantânea. Desmonta de verdade só além da retenção, e aí a
    // silhueta cinza do chunk volta.
    const KEEP = CONFIG.streamKeepRadius;
    for (const [key, e] of [...this.entries]) {
      if (desired.has(key)) continue;
      const ring = Math.max(Math.abs(e.cx - ccx), Math.abs(e.cz - ccz));
      if (ring <= KEEP) {
        if (!e.built && this.queued.has(key)) {
          this.queued.delete(key);
          this.queue = this.queue.filter(q => q !== e);
        }
        continue;
      }
      {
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
    if (this.queue.length > 1) this.queue.sort((a, b) => {
      const score = (e: Entry) => {
        const dx = e.cx - ccx, dz = e.cz - ccz;
        return Math.hypot(dx, dz) - (dx * fx + dz * fz) * 0.6;
      };
      return score(a) - score(b);
    });
    const t0 = performance.now();
    let builtThisFrame = 0;
    // Orçamento por frame: garante 1 chunk mínimo para a fila não travar,
    // respeitando buildBudgetMs antes de montar o próximo.
    while (this.queue.length && (builtThisFrame < 1 || performance.now() - t0 < CONFIG.buildBudgetMs)) {
      const e = this.queue.shift()!;
      this.queued.delete(e.key);
      builtThisFrame++; this.buildsAttempted++;
      if (!this.entries.has(e.key) || !e.data) continue;
      if (e.built && e.builtLevel === e.level) continue;
      const reuseGround = e.built?.group?.getObjectByName?.('chunk-ground');
      if (reuseGround && e.built) e.built.group.remove(reuseGround);
      let built: BuiltChunk;
      try {
        built = this.builder.build(e.data, this.city.manifest, e.level, reuseGround);
      } catch (err: any) {
        if (reuseGround && e.built) e.built.group.add(reuseGround);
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
      if (gen === this.gen) {
        this.prefetched.set(key, data); this.prefetchedCount++;
        this.onChunkData(data);
      }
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
    this.lastPrefetchChunk = '';
  }
}
export function chunksInRadius(cx: number, cz: number, r: number): string[] {
  const out: string[] = [];
  for (let z = cz - r; z <= cz + r; z++) for (let x = cx - r; x <= cx + r; x++) out.push(x + ',' + z);
  return out;
}

// Espera um respiro do navegador (idle) sem travar a pré-leitura se a
// API não existir (testes/Node): timeout curto faz o mesmo papel.
function idleWait(): Promise<void> {
  return new Promise(resolve => {
    const ric = (globalThis as any).requestIdleCallback;
    if (typeof ric === 'function') ric(() => resolve(), { timeout: 120 });
    else setTimeout(resolve, 30);
  });
}
