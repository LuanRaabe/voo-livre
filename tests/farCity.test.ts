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

  test('chão distante tem a cor do solo dessaturada (build 81) e a névoa fecha antes da borda do mundo', () => {
    for (const c of 'CVSXPAIME')
      expect(/^#[0-9a-f]{6}$/.test(FAR_GROUND_COLORS[c])).toBe(true);
    const rgb = (hex: string) => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
    const [pr, pg, pb] = rgb(FAR_GROUND_COLORS.P);
    expect(pg).toBeGreaterThan(pr); // parque esverdeado, não cinza
    expect(pg).toBeGreaterThan(pb);
    const [ar, , ab] = rgb(FAR_GROUND_COLORS.A);
    expect(ar).toBeGreaterThan(ab); // areia quente
    expect(CONFIG.fogFar).toBeLessThanOrEqual(768);
    expect(CONFIG.fogNear).toBeLessThan(CONFIG.fogFar);
  });

  test('streamer pré-lê todos os chunks do cache (sem fetch extra no raio)', async () => {
    const { manifest, chunks } = generateCity('orla', 'centro-01');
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
    // build 97: o padrão virou janela de 5 chunks; aqui testamos a
    // pré-leitura do mapa inteiro (janela 0), como no Modo Livre.
    streamer.prefetchWindowChunks = 0;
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

describe('silhueta incremental + upload parcial (build 45)', () => {
  // THREE/document mínimos: FarCity só monta malha instanciada e o
  // canvas do chão distante.
  function mockThree() {
    class Obj3D {
      position = { x: 0, y: 0, z: 0, set(x: number, y: number, z: number) { this.x = x; this.y = y; this.z = z; } };
      scale = { x: 1, y: 1, z: 1, set(x: number, y: number, z: number) { this.x = x; this.y = y; this.z = z; } };
      rotation = { set() {} };
      matrix = new Float32Array(16);
      updateMatrix() {
        this.matrix.fill(0);
        this.matrix[0] = this.scale.x; this.matrix[5] = this.scale.y; this.matrix[10] = this.scale.z;
        this.matrix[12] = this.position.x; this.matrix[14] = this.position.z;
      }
    }
    class InstancedMesh {
      count: number; name = ''; frustumCulled = true;
      castShadow = false; receiveShadow = false;
      instanceMatrix: any;
      constructor(public geometry: any, public material: any, capacity: number) {
        this.count = capacity;
        this.instanceMatrix = {
          array: new Float32Array(capacity * 16),
          ranges: [] as { start: number; count: number }[],
          needsUpdate: false,
          addUpdateRange(start: number, count: number) { this.ranges.push({ start, count }); },
        };
      }
      setMatrixAt(i: number, m: Float32Array) { this.instanceMatrix.array.set(m, i * 16); }
      instanceColor: any = null;
      setColorAt(i: number, c: any) {
        if (!this.instanceColor)
          this.instanceColor = { array: new Float32Array(4096 * 3), needsUpdate: false };
        this.instanceColor.array.set([1, 1, 1], i * 3);
      }
    }
    class Group {
      children: any[] = []; name = '';
      add(o: any) { this.children.push(o); }
      remove(o: any) { this.children = this.children.filter(c => c !== o); }
      traverse(fn: (o: any) => void) { this.children.forEach(fn); }
    }
    return {
      CanvasTexture: class { colorSpace = ''; magFilter = 0; minFilter = 0; generateMipmaps = true; dispose() {} },
      SRGBColorSpace: 'srgb', LinearFilter: 1,
      PlaneGeometry: class {
        attributes = { position: { count: 0, getX: () => 0, getZ: () => 0, setY() {} } };
        rotateX() {} dispose() {}
      },
      BoxGeometry: class { translate() {} dispose() {} },
      MeshBasicMaterial: class { map: any; constructor(o: any) { this.map = o?.map; } dispose() {} },
      Color: class { constructor(public hex: string) {} },
      Mesh: class {
        rotation = { x: 0 }; position = { set() {} }; name = '';
        constructor(public geometry: any, public material: any) {}
      },
      Group, InstancedMesh, Object3D: Obj3D,
    };
  }

  test('addChunk monta chunk a chunk, dedupe, e sobe só o trecho alterado', async () => {
    const { FarCity } = await import('../src/world/farCity');
    const prevThree = (globalThis as any).THREE;
    const prevDoc = (globalThis as any).document;
    (globalThis as any).THREE = mockThree();
    (globalThis as any).document = {
      createElement: () => ({ width: 0, height: 0, getContext: () => ({
        fillStyle: '', fillRect() {},
        createImageData: (w: number, h: number) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }),
        putImageData() {},
      }) }),
    };
    try {
      const scene = { added: [] as any[], add(o: any) { this.added.push(o); }, remove() {} };
      const far = new FarCity(scene as any);
      far.setManifest({ size: 4, cells: 'C'.repeat(16), fog: '#bfe6f7' } as any);
      const mk = (cx: number, cz: number, n: number): ChunkData => ({
        chunk: [cx, cz], cells: '', props: [], food: [], perches: [],
        buildings: Array.from({ length: n }, (_, i) => ({ x: i * 2, z: 0, w: 2, d: 2, h: 10 + i } as any)),
      });
      expect(far.boxCount).toBe(0);
      far.addChunk(mk(0, 0, 3));
      expect(far.boxCount).toBe(3);
      let mesh = (far as any).mesh;
      expect(mesh.count).toBe(3);
      expect(mesh.instanceMatrix.ranges).toEqual([{ start: 0, count: 48 }]);
      far.addChunk(mk(0, 0, 3)); // repetido: no-op
      expect(far.boxCount).toBe(3);
      far.addChunk(mk(1, 0, 2));
      expect(far.boxCount).toBe(5);
      mesh = (far as any).mesh;
      expect(mesh.count).toBe(5);
      expect(mesh.instanceMatrix.ranges[1]).toEqual({ start: 48, count: 32 });
      // esconder/restaurar um chunk: range só dele, matriz zera e volta
      far.setChunkBuilt(0, 0, true);
      expect(mesh.instanceMatrix.ranges[2]).toEqual({ start: 0, count: 48 });
      expect(mesh.instanceMatrix.array[0]).toBe(0);
      far.setChunkBuilt(0, 0, false);
      expect(mesh.instanceMatrix.array[0]).toBeGreaterThan(0);
      // crescimento do buffer: dobra a capacidade e preserva as matrizes
      const before = mesh.instanceMatrix.array[0];
      far.addChunk(mk(2, 0, 2000));
      mesh = (far as any).mesh;
      expect(far.boxCount).toBe(2005);
      expect(mesh.count).toBe(2005);
      expect(mesh.instanceMatrix.array.length).toBeGreaterThanOrEqual(2005 * 16);
      expect(mesh.instanceMatrix.array[0]).toBe(before);
      expect(mesh.frustumCulled).toBe(false);
    } finally {
      (globalThis as any).THREE = prevThree;
      (globalThis as any).document = prevDoc;
    }
  });

  test('histerese: entra no raio 2, só desmonta além do raio 3', async () => {
    const { manifest, chunks } = generateCity('orla', 'centro-01');
    const byKey = new Map(chunks.map(c => [c.chunk[0] + ',' + c.chunk[1], c]));
    const city = {
      manifest, source: 'json' as const,
      loadChunk: async (cx: number, cz: number) => byKey.get(cx + ',' + cz)!,
    };
    let disposed = 0;
    const builder = {
      build: () => ({ group: {}, foodMeshes: [] }),
      dispose: () => { disposed++; },
    } as any;
    const scene = { add() {}, remove() {} } as any;
    const streamer = new ChunkStreamer(scene, city, builder);
    const lost: string[] = [];
    streamer.onChunkBuilt = (cx, cz, built) => { if (!built) lost.push(cx + ',' + cz); };
    const settle = async (x: number, z: number) => {
      for (let i = 0; i < 3; i++) {
        streamer.update(x, z, 0);
        await new Promise(r => setTimeout(r, 5));
      }
      streamer.update(x, z, 0);
    };
    // Centro da cidade (spawn da Orla é sobre o mar, na borda:
    // raio 2 ali não fecha os 25 chunks).
    const x = 0, z = 0;
    await settle(x, z);
    expect(streamer.activeCount).toBe(25);
    // 1 chunk pro lado: a coluna que saiu do raio 2 fica retida no 3
    await settle(x + 128, z);
    expect(streamer.activeCount).toBe(30);
    expect(lost.length).toBe(0);
    // mais 1: a coluna original passa do raio 3 e desmonta (5 chunks)
    await settle(x + 256, z);
    expect(streamer.activeCount).toBe(30);
    expect(lost.length).toBe(5);
    // volta 1 chunk: a coluna retida continua montada, nada mais se perde
    await settle(x + 128, z);
    expect(streamer.activeCount).toBe(30);
    expect(lost.length).toBe(5);
    expect(disposed).toBeGreaterThan(0); // trocas de nível dispõem o antigo
    streamer.disposeAll();
  });

  test('pré-leitura direcional avisa chunk a chunk antes de terminar', async () => {
    const { manifest, chunks } = generateCity('orla', 'centro-01');
    const byKey = new Map(chunks.map(c => [c.chunk[0] + ',' + c.chunk[1], c]));
    const order: string[] = [];
    const city = {
      manifest, source: 'json' as const,
      loadChunk: async (cx: number, cz: number) => {
        order.push(cx + ',' + cz);
        return byKey.get(cx + ',' + cz)!;
      },
    };
    const builder = { build: () => ({ group: {}, foodMeshes: [] }), dispose: () => {} } as any;
    const scene = { add() {}, remove() {} } as any;
    const streamer = new ChunkStreamer(scene, city, builder);
    streamer.prefetchWindowChunks = 0; // janela 0: pré-lê o mapa inteiro
    const events: string[] = [];
    streamer.onChunkData = (c) => events.push('data ' + c.chunk[0] + ',' + c.chunk[1]);
    streamer.onAllChunks = () => events.push('all');
    const prevConc = (CONFIG as any).prefetchConcurrency;
    (CONFIG as any).prefetchConcurrency = 1;
    try {
      // heading 0 = +z: chunk longe na frente (6,11) lê antes do de
      // trás na mesma distância (6,0)
      streamer.prefetchAll(0, 0, 0);
      await new Promise<void>((resolve) => {
        const t = setInterval(() => {
          if (events.includes('all')) { clearInterval(t); resolve(); }
        }, 5);
      });
    } finally {
      (CONFIG as any).prefetchConcurrency = prevConc;
    }
    expect(order.length).toBe(144);
    expect(order.indexOf('6,11')).toBeLessThan(order.indexOf('6,0'));
    expect(events.filter(e => e.startsWith('data ')).length).toBe(144);
    expect(events[events.length - 1]).toBe('all');
    streamer.disposeAll();
  });
});
