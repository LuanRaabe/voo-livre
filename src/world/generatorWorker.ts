// Web Worker para geração procedural de cidades fora da thread principal (Fase 5).
// Mantém menu e tela de loading responsivos em mapas grandes ou celulares mais fracos.
import { generateCity } from './generator';

interface GenerateRequest {
  id: number;
  patternId: string;
  seed: string;
}

self.onmessage = (event: MessageEvent<GenerateRequest>) => {
  const { id, patternId, seed } = event.data;
  try {
    const { manifest, chunks } = generateCity(patternId, seed);
    (self as any).postMessage({ id, ok: true, manifest, chunks });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    (self as any).postMessage({ id, ok: false, error: message });
  }
};
