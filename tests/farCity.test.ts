import { describe, expect, test } from 'bun:test';
import { generateCity } from '../src/world/generator';
import { FAR_GROUND_COLORS, farBoxes, silhouetteColor } from '../src/world/farCity';
import { ChunkStreamer } from '../src/world/chunkStreamer';
import { CONFIG } from '../src/config';
import type { ChunkData } from '../src/world/cityTypes';

describe('silhueta distante (build 43)', () => {
  test('farBoxes preserva pegada e altura dos prédios, em coordenadas de mundo', () => {
    const { chunks } = generateCity('orla', 'fortaleza-01');
    const ch = chunks.find(c => c.buildings.length > 0)!;
    const boxes = farBoxes(ch);
    expect(boxes.length).toBe(ch.buildings.length);
    const CS = 4, N = 384, CH = 32;
    const ox = (ch.chunk[0] * CH - N / 2) * CS;
    const oz = (ch.chunk[1] * CH - N / 2) * CS;
    for (let i = 0; i < ch.buildings.length; i++) {
      const b = ch.buildings[i], box = boxes[i];
      expect(box.x).toBeCloseTo(ox + (b.x + b.w / 2) * CS, 5);
      expect(box.z).toBeCloseTo(oz + (b.z + b.d / 2) * CS, 5);
      expect(box.w).toBeCloseTo(Math.max(1, b.w * CS - 2.4), 5);
      expect(box.d).toBeCloseTo(Math.max(1, b.d * CS - 2.4), 5);
      expect(box.h).toBeCloseTo(Math.max(1, b.h), 5);
    }
  });

  test('farBoxes devolve vazio quando o chunk não tem prédio', () => {
    const chunk: ChunkData = { chunk: [0, 0], cells: '', buildings: [], props: [], food: [], perches: [] };
    expect(farBoxes(chunk)).toEqual([]);
  });

  test('silhouetteColor é cinza determinístico e não igual à névoa', () => {
    const a = silhouetteColor('#bfe6f7');
    const b = silhouetteColor('#bfe6f7');
    expect(a).toBe(b);
    expect(/^#[0-9a-f]{6}$/.test(a)).toBe(true);
    const r = parseInt(a.slice(1, 3), 16), g = parseInt(a.slice(3, 5), 16), b2 = parseInt(a.slice(5, 7), 16);
    expect(Math.max(r, g, b2) - Math.min(r, g, b2)).toBeLessThan(40);
    expect(a).not.toBe('#bfe6f7');
  });

  test('FAR_GROUND_COLORS cobre todos os tipos de célula', () => {
    for (const c of 'CVSXPAIME') expect(typeof FAR_GROUND_COLORS[c]).toBe('string');
  });

  test('chão distante é cinza neutro (sem verde de grama) e a névoa fecha antes da borda do mundo', () => {
    for (const c of 'CVSXPAIME') {
      const hex = FAR_GROUND_COLORS[c];
      expect(/^#[0-9a-f]{6}$/.test(hex)).toBe(true);
      const r = parseInt(hex.slice(1, 3), 16), g = parseInt(hex.slice(3, 5), 16), b = parseInt(hex.slice(5, 7), 16);
      expect(Math.max(r, g, b) - Math.min(r, g, b)).toBeLessThan(20);
    }
    expect(CONFIG.fogFar).toBeLessThanOrEqual(768);
    expect(CONFIG.fogNear).toBeLessThan(CONFIG.fogFar);
  });

  test('streamer pré-lê todos os chunks do cache (sem fetch extra no raio)', async () => {
    const { manifest, chunks } = generateCity('centro', 'centro-01');
    const byKey = new Map(chunks.map(c => [c.chunk[0] + ',' + c.chunk[1], c]));
    let calls = 0;
    const city = {
      manifest,
      source: 'json' as const,
      loadChunk: async (cx: number, cz: number) => { calls++; return byKey.get(cx + ',' + cz)!; },
    };
    const builder = { build: () => ({ group: {}, foodMeshes: [] }), dispose: () => {} } as any;
    const scene = { add() {}, remove() {} } as any;
    const streamer = new ChunkStreamer(scene, city, builder);
    let received: ChunkData[] | null = null;
    streamer.onAllChunks = (cs) => { received = cs; };
    streamer.prefetchAll(manifest.spawn.x, manifest.spawn.z);
    // espera a pré-leitura terminar
    await new Promise<void>((resolve) => {
      const t = setInterval(() => { if (received) { clearInterval(t); resolve(); } }, 5);
    });
    expect(received!).not.toBeNull();
    expect(received!.length).toBe(144);
    expect(calls).toBe(144);
    // ordenado
    for (let i = 1; i < received!.length; i++)
      expect(received![i - 1].chunk[1] * 100 + received![i - 1].chunk[0])
        .toBeLessThanOrEqual(received![i].chunk[1] * 100 + received![i].chunk[0]);
    const before = calls;
    streamer.update(manifest.spawn.x, manifest.spawn.z, 0);
    await new Promise(r => setTimeout(r, 20));
    // não houve fetch novo: tudo veio do cache
    expect(calls).toBe(before);
    expect(streamer.readyCount).toBe(144);
    streamer.disposeAll();
  });
});
