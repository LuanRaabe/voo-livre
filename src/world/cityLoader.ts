// Carregamento de cidade: manifest JSON oficial via fetch com
// fallback em memória (mesma seed = mesma cidade) e cache de cidades geradas.
import { generateCity, PATTERNS } from './generator';
import { manifestSchemaError, type CityManifest, type CityData, type ChunkData } from './cityTypes';
import type { MenuSelection } from '../ui/menu';

// ---------- cidades: JSON oficial via fetch, gerada em memória ----------
export const generatedCache = new Map<string, { manifest: CityManifest; chunks: Map<string, ChunkData> }>();
const manifestCache = new Map<string, CityManifest>();
let fetchFallback = false;
export async function fetchManifest(patternId: string): Promise<CityManifest> {
  if (manifestCache.has(patternId)) return manifestCache.get(patternId)!;
  try {
    const res = await fetch(`assets/cities/${patternId}/manifest.json`);
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const manifest = await res.json();
    const schemaError = manifestSchemaError(manifest);
    if (schemaError) throw new Error(`cidade ${patternId} recusada: ${schemaError}`);
    manifestCache.set(patternId, manifest);
    return manifest;
  } catch (e) {
    // Se o espaço não servir o JSON aninhado, gera a oficial em memória
    // (mesma seed = mesma cidade) pra nunca travar o jogo.
    console.warn('manifest fetch/schema falhou, regenerando oficial v2 em memória', e);
    fetchFallback = true;
    const { manifest, chunks } = generateCity(patternId, PATTERNS[patternId].officialSeed);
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

export function isFetchFallback(): boolean {
  return fetchFallback;
}
