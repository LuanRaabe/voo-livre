// Carregamento de cidade: manifest JSON oficial via fetch com
// fallback em memória (mesma seed = mesma cidade) e cache de cidades geradas.
import { generateCity, ALL_PATTERNS, PATTERNS } from './generator';
import { manifestSchemaError, decodeManifest, type CityManifest, type CityData, type ChunkData } from './cityTypes';
import type { MenuSelection } from '../ui/menu';

// ---------- cidades: JSON oficial via fetch, gerada em memória ----------
export const generatedCache = new Map<string, { manifest: CityManifest; chunks: Map<string, ChunkData> }>();
const manifestCache = new Map<string, CityManifest>();
let fetchFallback = false;

// Chave do save ("padrão:seed") -> padrão, seed e se a seed é gerada
// (diferente da oficial). Chave inválida ou padrão desconhecido -> null.
// Build 59: a Cidade Grande (historia) só existe na seed oficial —
// mapa fixo não tem seed gerada; chave historia com outra seed é
// inválida e cai no padrão.
export interface CityKeyInfo { patternId: string; seed: string; generated: boolean; }
export function parseCityKey(cityKey: string): CityKeyInfo | null {
  if (typeof cityKey !== 'string') return null;
  const i = cityKey.indexOf(':');
  if (i <= 0) return null;
  const patternId = cityKey.slice(0, i);
  const seed = cityKey.slice(i + 1);
  if (!ALL_PATTERNS[patternId] || !seed) return null;
  if (patternId === 'historia')
    return seed === ALL_PATTERNS.historia.officialSeed
      ? { patternId, seed, generated: false } : null;
  return { patternId, seed, generated: seed !== PATTERNS[patternId].officialSeed };
}

// Cidade gerada a partir da seed do save: mesma seed = mesma cidade,
// então regenerar aqui devolve o mesmo mapa. Se já estiver no cache,
// devolve a mesma cidade sem gerar de novo.
export function ensureGeneratedCity(patternId: string, seed: string): CityManifest | null {
  if (!PATTERNS[patternId] || !seed) return null;
  const key = patternId + ':' + seed;
  const cached = generatedCache.get(key);
  if (cached) return cached.manifest;
  const { manifest, chunks } = generateCity(patternId, seed);
  generatedCache.set(key,
    { manifest, chunks: new Map(chunks.map(c => [c.chunk[0] + ',' + c.chunk[1], c])) });
  return manifest;
}
export async function fetchManifest(patternId: string): Promise<CityManifest> {
  if (manifestCache.has(patternId)) return manifestCache.get(patternId)!;
  try {
    const res = await fetch(`assets/cities/${patternId}/manifest.json`);
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const raw = await res.json();
    const schemaError = manifestSchemaError(raw);
    if (schemaError) throw new Error(`cidade ${patternId} recusada: ${schemaError}`);
    const manifest = decodeManifest(raw)!;
    manifestCache.set(patternId, manifest);
    return manifest;
  } catch (e) {
    // Se o espaço não servir o JSON aninhado, gera a oficial em memória
    // (mesma seed = mesma cidade) pra nunca travar o jogo.
    console.warn('manifest fetch/schema falhou, regenerando oficial v2 em memória', e);
    fetchFallback = true;
    const { manifest, chunks } = generateCity(patternId, ALL_PATTERNS[patternId].officialSeed);
    generatedCache.set(patternId + ':' + manifest.seed,
      { manifest, chunks: new Map(chunks.map(c => [c.chunk[0] + ',' + c.chunk[1], c])) });
    manifestCache.set(patternId, manifest);
    return manifest;
  }
}
export function cityDataFor(sel: MenuSelection, manifest: CityManifest): CityData {
  const gen = generatedCache.get(sel.patternId + ':' + sel.seed);
  if (gen) return { manifest, source: 'gerada', loadChunk: async (cx, cz) => gen.chunks.get(cx + ',' + cz)! };
  return {
    manifest, source: 'json',
    loadChunk: async (cx, cz) => {
      const name = `chunk_${String(cx).padStart(2, '0')}_${String(cz).padStart(2, '0')}.json`;
      try {
        const res = await fetch(`assets/cities/${sel.patternId}/chunks/${name}`);
        if (!res.ok) throw new Error('HTTP ' + res.status);
        return await res.json();
      } catch (e) {
        if (!fetchFallback) { fetchFallback = true; console.warn('chunk fetch falhou, fallback em memória', e); }
        const { manifest: m, chunks } = generateCity(sel.patternId, sel.seed);
        generatedCache.set(sel.patternId + ':' + sel.seed,
          { manifest: m, chunks: new Map(chunks.map(c => [c.chunk[0] + ',' + c.chunk[1], c])) });
        return chunks.find(c => c.chunk[0] === cx && c.chunk[1] === cz)!;
      }
    },
  };
}


declare const __GENERATOR_WORKER_FILE__: string | undefined;

let cityWorker: Worker | null = null;
let cityWorkerDisabled = false;
let cityWorkerSeq = 0;
const cityWorkerPending = new Map<number, {
  resolve: (res: { manifest: CityManifest; chunks: ChunkData[] }) => void;
  reject: (err: Error) => void;
}>();

function getCityWorker(): Worker | null {
  if (cityWorkerDisabled || typeof Worker === 'undefined') return null;
  if (cityWorker) return cityWorker;
  const workerFile = typeof __GENERATOR_WORKER_FILE__ !== 'undefined' ? __GENERATOR_WORKER_FILE__ : '';
  if (!workerFile) return null;
  try {
    const w = new Worker(`assets/${workerFile}`, { type: 'module' });
    w.onmessage = (event: MessageEvent<any>) => {
      const data = event.data;
      const pending = cityWorkerPending.get(data.id);
      if (!pending) return;
      cityWorkerPending.delete(data.id);
      if (data.ok) pending.resolve({ manifest: data.manifest, chunks: data.chunks });
      else pending.reject(new Error(data.error || 'Falha no worker de geração'));
    };
    w.onerror = () => {
      cityWorkerDisabled = true;
      for (const [, p] of cityWorkerPending) p.reject(new Error('Worker indisponível'));
      cityWorkerPending.clear();
      cityWorker = null;
    };
    cityWorker = w;
    return w;
  } catch {
    cityWorkerDisabled = true;
    return null;
  }
}

/**
 * Versão assíncrona de ensureGeneratedCity: roda no Web Worker quando disponível
 * e cai automaticamente para geração síncrona na thread principal em caso de falha.
 */
export async function ensureGeneratedCityAsync(patternId: string, seed: string): Promise<CityManifest | null> {
  if (!PATTERNS[patternId] || !seed) return null;
  const key = patternId + ':' + seed;
  const cached = generatedCache.get(key);
  if (cached) return cached.manifest;
  const worker = getCityWorker();
  if (!worker) return ensureGeneratedCity(patternId, seed);
  try {
    const res = await new Promise<{ manifest: CityManifest; chunks: ChunkData[] }>((resolve, reject) => {
      const id = ++cityWorkerSeq;
      cityWorkerPending.set(id, { resolve, reject });
      worker.postMessage({ id, patternId, seed });
    });
    generatedCache.set(key, {
      manifest: res.manifest,
      chunks: new Map(res.chunks.map(c => [c.chunk[0] + ',' + c.chunk[1], c])),
    });
    return res.manifest;
  } catch (e) {
    console.warn('generator worker falhou, usando geração na thread principal', e);
    return ensureGeneratedCity(patternId, seed);
  }
}

export function isFetchFallback(): boolean {
  return fetchFallback;
}
